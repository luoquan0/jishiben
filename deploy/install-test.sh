#!/bin/sh
# First installation only. Never modify an existing notebook or certificate.
set -eu
cd /opt/shiye-notes
address=${1:?provide a private IPv4 address}
port=${2:-18632}
case "$address" in *[!0-9.]*) exit 2 ;; esac
case "$port" in ''|*[!0-9]*) exit 2 ;; esac
test "$port" -ge 1024
test "$port" -le 65535
ip -o -4 addr show | awk '{print $4}' | cut -d/ -f1 | grep -Fxq "$address"
test -z "$(ss -H -lnt sport = ":$port")"
test -f ./shiye
test ! -e /etc/systemd/system/shiye-notes.service
test ! -e /var/lib/shiye-notes
test ! -e ./server.key
test ! -e ./server.crt
test ! -e ./shiye-notes.service
umask 077
chmod 755 /opt/shiye-notes ./shiye
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
  -days 180 -keyout server.key -out server.crt -subj "/CN=$address" \
  -addext "subjectAltName=IP:$address" -addext "basicConstraints=critical,CA:FALSE" \
  -addext "extendedKeyUsage=serverAuth"
chmod 644 server.crt
sed "s/LISTEN_ADDRESS/$address:$port/" shiye.service.in > shiye-notes.service
chmod 644 shiye-notes.service
systemd-analyze verify "$PWD/shiye-notes.service"
systemctl enable --now "$PWD/shiye-notes.service"
systemctl is-active shiye-notes.service
openssl x509 -in server.crt -noout -enddate -fingerprint -sha256
