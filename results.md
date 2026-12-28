CPython 3.14.11, libzstd 1.6.0, darwin arm64. Serial synthetic uploads, seed 100.

Upload uses level 6 with 4 workers. Background uses bounded decode + level 22 with 0 workers. Median milliseconds for 5 runs after 1 warmup, excluding I/O and verification. RSS is total process high water in MiB after the first pass in a fresh process per cell, including Python.

| File | Points | Upload B | L6 B | L22 B | Saved B | Saved % | L6 ms | BG ms | L6 RSS | BG RSS | Keep |
|:----|------:|-------:|----:|------:|------:|------:|------:|------:|------:|------:|:-----|
| gpx | 2 | 354 | 216 | 214 | 2 | 0.93 | 0.0040 | 0.0177 | 25.5 | 25.5 | L22 |
| gpx.gz | 2 | 229 | 238 | 238 | 0 | 0.00 | 0.0016 | 0.0047 | 25.4 | 25.5 | L6 |
| gpx | 60 | 6038 | 749 | 663 | 86 | 11.48 | 0.0184 | 0.5122 | 25.3 | 25.6 | L22 |
| gpx.gz | 60 | 880 | 890 | 890 | 0 | 0.00 | 0.0064 | 0.0250 | 25.5 | 25.4 | L6 |
| gpx | 600 | 58958 | 6482 | 3970 | 2512 | 38.75 | 0.1348 | 10.1319 | 26.0 | 26.8 | L22 |
| gpx.gz | 600 | 7119 | 7129 | 6835 | 294 | 4.12 | 0.0266 | 0.1565 | 25.4 | 25.6 | L22 |
| gpx | 9000 | 882158 | 100812 | 55537 | 45275 | 44.91 | 2.7310 | 136.7567 | 30.0 | 44.7 | L22 |
| gpx.gz | 9000 | 103517 | 96660 | 93153 | 3507 | 3.63 | 0.5919 | 4.4619 | 26.1 | 27.9 | L22 |

All 16 frames decoded byte-for-byte to the uploaded files, including gzip wrappers. All GPX point counts and gzip round trips passed. Keep L22 only when strictly smaller.
