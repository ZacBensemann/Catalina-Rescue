"""Encode the four orchestral masters after render.py."""
import subprocess
from pathlib import Path
import imageio_ffmpeg
dest = Path('src/assets/audio')
dest.mkdir(exist_ok=True, parents=True)
for title,slug in [('FirstLight','first-light'),('Soundings','soundings'),('Pursuit','pursuit'),('Squall','squall')]:
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-loglevel','error','-y',
                    '-i','screenshots/'+title+'.wav','-b:a','160k',str(dest/(slug+'.mp3'))],check=True)
