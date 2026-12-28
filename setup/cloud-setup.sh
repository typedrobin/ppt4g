#!/bin/bash
set -e
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends \
  libreoffice-impress poppler-utils \
  fonts-noto-cjk fonts-noto-cjk-extra fonts-dejavu-core zip unzip
npm install -g pptxgenjs@4.0.1 sharp@0.35.5
pip install --break-system-packages python-pptx==1.0.2 lxml Pillow numpy
