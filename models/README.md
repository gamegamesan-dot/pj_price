# 写真の背景を白にするモデル（8.182）

| ファイル | 中身 | ライセンス |
| --- | --- | --- |
| `u2netp.onnx` | U²-Netp（U-2-Net の小さい版・320×320 の入力・前景の濃さを返す）。ONNX は rembg（MIT・Daniel Gatis）が配っているもの（`https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx`）を、そのまま置いています。SHA-256：`309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8` | **Apache License 2.0**（`LICENSE-U-2-Net.txt`）。原作：Xuebin Qin ほか「U²-Net: Going Deeper with Nested U-Structure for Salient Object Detection」（https://github.com/xuebinqin/U-2-Net） |

- 画面（index.html の「スマホで出品」）が、onnxruntime-web 1.20.1（MIT・jsdelivr から版を固定して読む）の WebAssembly で、**端末の中で**動かします。写真を外へは送りません
- 初回に取ったモデルと部品は、端末の控え（Cache Storage `pj-bg-v1`）に入れ、2回目からはそこから読みます
- 商用で使えるライセンス（Apache License 2.0）のものだけを置いています。RMBG（BRIA・非商用）や @imgly/background-removal（AGPL）は使っていません
