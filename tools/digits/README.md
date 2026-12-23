# The number reader's training

`lib/rangex-digits.bin` was trained only on numbers drawn by `gen.py` (the RangeX screen's typeface, Inter, and Roboto, with blur, tilt, reflections, low light, noise and JPEG damage). No photo of the owner was used for training or is stored here.

In an empty folder: `pip install jax optax numpy pillow opencv-python-headless fonttools brotli`; `npm pack @fontsource/inter@5.3.2 @fontsource/roboto@5.3.1`, unpacked as `fontsource-inter-5.3.2/` and `fontsource-roboto-5.3.1/`; copy the three scripts there; `python gen.py` (a sheet of samples), `python train.py 2400 3600` (seconds, steps; writes `w.pkl`; the shipped weights had 1,500 steps of this, then `python train.py 900 1000 -c` to settle). Then run `export.py` from the folder with `w.pkl` in it; the copy in this folder writes `lib/rangex-digits.bin`. Check with `node test/panelread.mjs`.
