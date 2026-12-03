#!/usr/bin/env python3
"""Assemble public/index.html from src/ (page template + analysis + demux + stretch)."""
from pathlib import Path
root = Path(__file__).parent
page = (root / 'src/page.src.html').read_text()
out = page.replace('/*ANALYSIS*/', (root / 'src/analysis.js').read_text()).replace('/*DEMUX*/', (root / 'src/demux.js').read_text()).replace('/*STRETCH*/', (root / 'src/stretch.js').read_text())
(root / 'public/index.html').write_text(out)
print('public/index.html', len(out), 'bytes')
