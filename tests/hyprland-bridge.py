# Lets Hyprland (which asks for xdg_wm_base version 6) run inside Sway (which has version 5). Everything else passes through untouched.
import array, os, socket, sys, threading
host, own = sys.argv[1:3]
NAME = b'\x0c\0\0\0xdg_wm_base\0'
def pump(src, dst, old, new):
    old, new = NAME + bytes([old, 0, 0, 0]), NAME + bytes([new, 0, 0, 0])
    try:
        while True:
            data, extra, _, _ = src.recvmsg(65536, socket.CMSG_SPACE(28 * 4))
            if not data: break
            fds = array.array('i')
            for level, kind, raw in extra:
                if level == socket.SOL_SOCKET and kind == socket.SCM_RIGHTS: fds.frombytes(raw[:len(raw) - len(raw) % fds.itemsize])
            data = data.replace(old, new)
            sent = dst.sendmsg([data], [(socket.SOL_SOCKET, socket.SCM_RIGHTS, fds)] if fds else [])
            if sent < len(data): dst.sendall(data[sent:])
            for fd in fds: os.close(fd)
    except OSError: pass
    for s in (src, dst):
        try: s.shutdown(socket.SHUT_RDWR)
        except OSError: pass
server = socket.socket(socket.AF_UNIX); server.bind(own); server.listen()
while True:
    client, _ = server.accept(); real = socket.socket(socket.AF_UNIX); real.connect(host)
    threading.Thread(target=pump, args=(real, client, 5, 6), daemon=True).start()
    threading.Thread(target=pump, args=(client, real, 6, 5), daemon=True).start()
