"""Announce plainpage.local on the local network, following this Mac's IP address when it changes."""
import re, signal, subprocess, sys, time
NAME = 'plainpage'
def address():
    out = subprocess.run(['/sbin/route', '-n', 'get', 'default'], capture_output=True, text=True).stdout
    m = re.search(r'interface: (\S+)', out)
    names = ([m.group(1)] if m else []) + ['en0', 'en1']
    for n in names:                      # a VPN interface has no answer here, so Wi-Fi is tried next
        ip = subprocess.run(['/usr/sbin/ipconfig', 'getifaddr', n], capture_output=True, text=True).stdout.strip()
        if ip: return ip
child, current = None, None
def stop(*_):
    if child: child.terminate()
    sys.exit(0)
signal.signal(signal.SIGTERM, stop); signal.signal(signal.SIGINT, stop)
while True:
    ip = address()
    if ip != current or (child and child.poll() is not None):
        if child: child.terminate(); child.wait(); child = None
        if ip: child = subprocess.Popen(['/usr/bin/dns-sd', '-P', 'Plainpage', '_http._tcp', 'local', '80', NAME + '.local', ip], stdout=subprocess.DEVNULL)
        current = ip; print(time.strftime('%H:%M:%S'), NAME + '.local ->', ip, flush=True)
    time.sleep(10)
