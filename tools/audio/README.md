# MAYDAY Pacific audio workshop

Use these tools to regenerate the original orchestral loops and synthetic pilot calls. The game plays the rendered assets. All synthesis runs locally after the first download.

## Prepare the renderer

Run these commands from the repository root in PowerShell with 64-bit Python 3.10 and Windows curl. The environment, samples, voice models and WAV masters stay under the ignored `screenshots/` directory.

```powershell
New-Item -ItemType Directory -Force screenshots | Out-Null
py -3.10 -m venv screenshots/audio-env
$python = "screenshots/audio-env/Scripts/python.exe"
& $python -m pip install -r tools/audio/requirements.txt
```

## Orchestral music

`overture.py` contains **First Light** for the lobby. `action.py` contains **Soundings** for combat. Dogfights cycle through *Soundings*, *Pursuit* and *Squall*. The scores sequence notes using quarter beats, MIDI pitch and velocity. The renderer layers the instruments and wraps the room reflections around each loop.

```powershell
& $python tools/audio/samples.py
& $python tools/audio/render.py
& $python tools/audio/encode.py
```

The first command caches 118 WAV files and a pitch manifest in `screenshots/orchestra/`. The renderer writes `screenshots/FirstLight.wav`, `screenshots/Soundings.wav`, `screenshots/Pursuit.wav` and `screenshots/Squall.wav`. To revise just one score, pass `overture`, `action`, `pursuit` or `squall` to `render.py`. The encoder expects all four masters and replaces the four stereo music MP3s at 160 kbps under `src/assets/audio/`.

The instrument recordings come from Versilian Studios and contributors, [VSCO 2 Community Edition at revision 4403009](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e), released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

## Pilot radio

Download the quantized model and voice vectors from the [Kokoro ONNX v1.0 model release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0). These SHA-256 values identify the files used for this build.

```powershell
$release = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
$files = @{
  "kokoro-v1.0.int8.onnx" = "6E742170D309016E5891A994E1CE1559C702A2CCD0075E67EF7157974F6406CB"
  "voices-v1.0.bin" = "BCA610B8308E8D99F32E6FE4197E7EC01679264EFED0CAC9140FE9C29F1FBF7D"
}
foreach ($name in $files.Keys) {
  $path = "screenshots/$name"
  curl.exe -fL --retry 2 "$release/$name" -o $path
  if ($LASTEXITCODE -ne 0 -or (Get-FileHash $path -Algorithm SHA256).Hash -ne $files[$name]) {
    throw "Download or checksum failed for $name"
  }
}
& $python tools/audio/voices.py
```

Edit the original calls in `lines.json` and rerun `voices.py` to change wording, speaker or speed. The cast uses Michael for lead, Fenrir for wing, George for control and Eric for ace. The script adds receiver filtering and squelch, then writes `screenshots/Pilots.wav`. Keep `src/assets/audio/pilots.mp3` and its clip timing index `pilots.json` together whenever calls change. Listen for clipped syllables at both ends of each call and check the mix during a dogfight.

Hexgrad's [Kokoro-82M model](https://huggingface.co/hexgrad/Kokoro-82M) lists [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) for its weights. See the [voice catalog](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) for the supplied voices. The [kokoro-onnx Python wrapper](https://github.com/thewh1teagle/kokoro-onnx/blob/main/LICENSE) uses the MIT license. The release credits Taylor Chu for the int8 conversion.
