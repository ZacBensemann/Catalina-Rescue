"""Generate offline radio calls using Kokoro v1.0, never pilot microphones."""
import os, json, subprocess
from pathlib import Path
import numpy as np
import imageio_ffmpeg
from scipy import signal
from scipy.io import wavfile
from kokoro_onnx import Kokoro

tmp = Path('screenshots')
dest = Path('src/assets/audio')
dest.mkdir(exist_ok=True, parents=True)
rng = np.random.default_rng(47)
rate = 24000
cast = dict(lead='am_michael', wing='am_fenrir', control='bm_george', ace='am_eric')
model = Kokoro(str(tmp/'kokoro-v1.0.int8.onnx'), str(tmp/'voices-v1.0.bin'))
calls = json.loads(Path(__file__).with_name('lines.json').read_text())
clips, index = [], {}
def radio(samples, role):
    # Soft compression, receiver bandpass, a little mic saturation and short
    # squelch tails. Keep high consonants clear against the radial engines.
    ix = np.flatnonzero(abs(samples) > .012)
    if not ix.size:
        raise ValueError('Silent line')
    x = samples[max(0,ix[0]-750):ix[-1]+1600]
    low,high = {'lead':(190,4400),'wing':(250,3900),'ace':(260,3650),'control':(210,4200)}[role]
    def band(x):
        return signal.sosfilt(signal.butter(3,[low,high],'band',fs=rate,output='sos'),x)
    x = band(x)
    x = np.tanh(x*.32/(x.std()+1e-6))
    x = .135*x/(x.std()+1e-6)
    x = np.pad(x,(1440,3000))
    time = np.arange(len(x))/rate
    noise = band(rng.normal(size=len(x)))
    key = np.exp(-time*55)+np.exp(-abs(time-time[-1]+.08)*38)
    x += noise*(.005+.12*key)
    x += .015*np.sin(time*2*np.pi*850)*key
    x[:120] *= np.linspace(0,1,120)
    x[-480:] *= np.linspace(1,0,480)
    return np.clip(x,-.92,.92)

cursor = 0
for event, variants in calls.items():
    index[event]=[]
    for line in variants:
        role=line['voice']
        voice=cast[role]
        data,sr=model.create(line['text'],voice=voice,speed=line['speed'],lang='en-gb' if voice.startswith('b') else 'en-us')
        assert sr==rate
        clip=radio(data,role)
        index[event].append([round(cursor/rate,5),round(len(clip)/rate,5)])
        clips.extend([clip,np.zeros(3600)])
        cursor+=len(clip)+3600
    print(event,cursor/rate,flush=True)
out=tmp/'Pilots.wav'
wavfile.write(out,rate,(np.concatenate(clips)*32767).astype('<i2'))
subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-loglevel','error','-y','-i',str(out),'-b:a','64k',str(dest/'pilots.mp3')],check=True)
(dest/'pilots.json').write_text(json.dumps(index,indent=2))
