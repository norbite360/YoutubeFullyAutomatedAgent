import os
os.add_dll_directory(r"C:\Users\PULSE Electronics\Desktop\ffmpeg\bin")
import numpy as np
import soundfile as sf
import uvicorn
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from f5_tts.api import F5TTS

app = FastAPI()

# Note: The first time you run this, it will download the model weights (approx 1-2GB)
print("Initializing F5-TTS Engine...")
tts = F5TTS()

class TTSRequest(BaseModel):
    text: str
    output_path: str
    ref_audio: str = "ref.wav"    # 10s voice sample
    ref_text: str = ""            # Transcription of that 10s sample

@app.post("/generate")
async def generate_voice(request: TTSRequest):
    try:
        # Validate reference audio exists
        if not os.path.exists(request.ref_audio):
            raise HTTPException(status_code=404, detail=f"Reference audio not found: {request.ref_audio}")

        # Ensure the output directory exists
        output_dir = os.path.dirname(request.output_path)
        if output_dir:
            os.makedirs(output_dir, exist_ok=True)

        print(f"🎙️ Generating voice for: {request.text[:60]}...")

        # F5TTS.infer() returns (audio_wave, sample_rate, spectrogram)
        # It does NOT accept an output_file parameter — we write to disk ourselves.
        wav, sr, _ = tts.infer(
            ref_file=request.ref_audio,
            ref_text=request.ref_text,
            gen_text=request.text,
        )

        # wav may be a torch.Tensor — convert to numpy for soundfile
        if hasattr(wav, 'numpy'):
            wav = wav.numpy()

        # Ensure correct dtype for soundfile (float32, range -1.0 to 1.0)
        wav = np.array(wav, dtype=np.float32)

        # If the model returns a 2D array (channels, samples), take first channel
        if wav.ndim > 1:
            wav = wav[0]

        # Write audio to disk
        sf.write(request.output_path, wav, sr)

        # Verify it was actually written
        if not os.path.exists(request.output_path):
            raise HTTPException(status_code=500, detail="Audio file was not written to disk.")

        file_size_kb = os.path.getsize(request.output_path) / 1024
        print(f"✅ Audio saved: {request.output_path} ({file_size_kb:.1f} KB)")

        return {
            "status": "success",
            "file": request.output_path,
            "sample_rate": sr,
            "size_kb": round(file_size_kb, 1)
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)