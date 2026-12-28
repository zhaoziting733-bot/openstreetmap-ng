"""Offline GPX storage benchmark. Run python3.14 -IB bench.py > results.md."""

import gzip
import os
import random
import resource
import statistics
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from compression import zstd
from datetime import datetime, timedelta


def gpx(count):
    rng = random.Random(100)
    start = datetime(2025, 5, 8, 12)
    lat, lon, ele = 515_000_000, -1_200_000, 210
    rows = ['<?xml version="1.0" encoding="UTF-8"?>',
            '<gpx version="1.1" creator="trace-bench" xmlns="http://www.topografix.com/GPX/1/1">',
            '<trk><trkseg>']
    for i in range(count):
        lat += rng.randint(70, 180)
        lon += rng.randint(30, 150) * (-1 if (i // 370) % 2 else 1)
        ele += rng.randint(-2, 2)
        stamp = start + timedelta(seconds=i)
        rows.append(f'<trkpt lat="{lat / 1e7:.7f}" lon="{lon / 1e7:.7f}">'
                    f'<ele>{ele / 10:.1f}</ele><time>{stamp.isoformat()}Z</time></trkpt>')
    rows.append('</trkseg></trk></gpx>')
    data = '\n'.join(rows).encode()
    assert len(data) <= 1_000_000
    assert len(ET.fromstring(data).findall('.//{*}trkpt')) == count
    return data


def decode(frame):
    decoder = zstd.ZstdDecompressor()
    data = decoder.decompress(frame, 80 << 20)
    assert decoder.eof and not decoder.unused_data
    return data


def worker(level):
    data = sys.stdin.buffer.read()
    options = {
        zstd.CompressionParameter.compression_level: level,
        zstd.CompressionParameter.nb_workers: 4 if level == 6 else 0,
    }
    times = []
    for i in range(6):
        start = time.perf_counter_ns()
        raw = data if level == 6 else decode(data)
        frame = zstd.compress(raw, options=options)
        elapsed = time.perf_counter_ns() - start
        if i == 0:
            peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        else:
            times.append(elapsed)
    mib = peak / (1 << 20 if sys.platform == 'darwin' else 1024)
    print(f'{statistics.median(times) / 1e6:.4f} {mib:.1f}', flush=True)
    sys.stdout.buffer.write(frame)


def measure(level, data, original):
    cmd = [sys.executable, '-IB', __file__, str(level)]
    stats, frame = subprocess.check_output(cmd, input=data).split(b'\n', 1)
    assert decode(frame) == original
    ms, rss = stats.decode().split()
    return frame, ms, rss


def report():
    print(f'CPython {sys.version.split()[0]}, libzstd {zstd.zstd_version}, '
          f'{sys.platform} {os.uname().machine}. Serial synthetic uploads, seed 100.\n')
    print('Upload uses level 6 with 4 workers. Background uses bounded decode + '
          'level 22 with 0 workers. Median milliseconds for 5 runs after 1 warmup, '
          'excluding I/O and verification. RSS is total process high water in MiB '
          'after the first pass in a fresh process per cell, including Python.\n')
    print('| File | Points | Upload B | L6 B | L22 B | Saved B | Saved % | L6 ms | BG ms | L6 RSS | BG RSS | Keep |')
    print('|:----|------:|-------:|----:|------:|------:|------:|------:|------:|------:|------:|:-----|')
    for count in (2, 60, 600, 9000):
        xml = gpx(count)
        zipped = gzip.compress(xml, compresslevel=6, mtime=0)
        assert gzip.decompress(zipped) == xml
        for name, upload in [('gpx', xml), ('gpx.gz', zipped)]:
            old, t6, m6 = measure(6, upload, upload)
            new, t22, m22 = measure(22, old, upload)
            saved = len(old) - len(new)
            print(f'| {name} | {count} | {len(upload)} | {len(old)} | {len(new)} | '
                  f'{saved} | {100 * saved / len(old):.2f} | {t6} | {t22} | {m6} | {m22} | '
                  f'{"L22" if saved > 0 else "L6"} |')
    print('\nAll 16 frames decoded byte-for-byte to the uploaded files, including gzip wrappers. '
          'All GPX point counts and gzip round trips passed. Keep L22 only when strictly smaller.')


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run with assertions enabled')
    if len(sys.argv) == 2:
        worker(int(sys.argv[1]))
    else:
        report()
