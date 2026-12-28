# GPS trace storage measurements

For [OpenStreetMap-NG #100](https://github.com/openstreetmap-ng/openstreetmap-ng/issues/100) and [this implementation](https://github.com/zhaoziting733-bot/openstreetmap-ng/commit/8d64fe7eef5c6d93f6f24f4c1221d9a134debc5b).

Run `python3.14 -IB bench.py` on macOS or Linux. This uses the standard library and synthetic GPX inputs with deterministic seeds. No network, database, trace uploads or personal coordinates are required. [Recorded measurements](results.md) include raw byte counts and timings.

The foreground codec matches the configured level 6 and four workers. Background time includes decoding the stored frame and compressing the exact original bytes at level 22 on one thread. Neither measurement includes storage I/O. Peak memory includes interpreter overhead. Sample sizes stop below 1 MB, so the results cannot predict peak memory for full-size uploads.

The 9,000-point XML input shrank from 100,812 to 55,537 bytes. Its gzip counterpart went from 96,660 to 93,153. Two small gzip inputs tied. This is why the worker compares actual frame sizes before changing storage and does not discard the archive wrapper.
