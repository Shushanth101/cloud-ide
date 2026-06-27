import { useEffect, useRef } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';

const Terminal = ({ socket }) => {
  const terminalRef = useRef(null);
  const xtermRef = useRef(null);
  const fitAddonRef = useRef(null);
  // Keep a ref to the socket so onData always sees the latest value
  const socketRef = useRef(socket);

  // Sync socketRef whenever the socket prop changes and emit initial size if available
  useEffect(() => {
    socketRef.current = socket;
    if (socket && xtermRef.current) {
      try {
        socket.emit('terminal:resize', {
          cols: xtermRef.current.cols,
          rows: xtermRef.current.rows,
        });
      } catch (err) {
        console.error('Failed to emit initial terminal size:', err);
      }
    }
  }, [socket]);

  // Initialize xterm once
  useEffect(() => {
    if (!terminalRef.current) return;

    const term = new XTerm({
      theme: {
        background: '#1e1e1e',
        foreground: '#cccccc',
        cursor: '#ffffff',
      },
      fontFamily: 'Menlo, Monaco, "Courier New", monospace',
      fontSize: 13,
      cursorBlink: true,
    });

    const fitAddon = new FitAddon();
    fitAddonRef.current = fitAddon;
    term.loadAddon(fitAddon);
    term.open(terminalRef.current);

    // Custom Key Bindings: Ctrl+C for copy, Ctrl+D for stopping a program (SIGINT), Ctrl+V for paste
    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown') return true;

      // Ctrl+C: Copy selection to clipboard
      if (event.ctrlKey && event.code === 'KeyC') {
        if (term.hasSelection()) {
          const selectedText = term.getSelection();
          navigator.clipboard.writeText(selectedText)
            .catch(err => console.error('Failed to copy text:', err));
          term.clearSelection();
        }
        return false;
      }

      // Ctrl+D: Stop program (send SIGINT '\x03')
      if (event.ctrlKey && event.code === 'KeyD') {
        if (socketRef.current) {
          socketRef.current.emit('terminal:write', '\x03');
        }
        return false;
      }

      // Ctrl+V: Paste from clipboard
      if (event.ctrlKey && event.code === 'KeyV') {
        navigator.clipboard.readText()
          .then(text => {
            if (socketRef.current && text) {
              socketRef.current.emit('terminal:write', text);
            }
          })
          .catch(err => console.error('Failed to paste text:', err));
        return false;
      }

      return true;
    });

    requestAnimationFrame(() => {
      try {
        fitAddon.fit();
        if (socketRef.current) {
          socketRef.current.emit('terminal:resize', {
            cols: term.cols,
            rows: term.rows,
          });
        }
      } catch (_) {}
    });

    xtermRef.current = term;

    const resizeObserver = new ResizeObserver(() => {
      requestAnimationFrame(() => {
        try { fitAddonRef.current?.fit(); } catch (_) {}
      });
    });
    resizeObserver.observe(terminalRef.current);

    // Always read from socketRef so we get the latest socket
    term.onData((data) => {
      if (socketRef.current) {
        socketRef.current.emit('terminal:write', data);
      }
    });

    term.onResize(({ cols, rows }) => {
      if (socketRef.current) {
        socketRef.current.emit('terminal:resize', { cols, rows });
      }
    });

    return () => {
      resizeObserver.disconnect();
      term.dispose();
    };
  }, []);

  // Listen for terminal output from the backend
  useEffect(() => {
    if (!socket || !xtermRef.current) return;

    const handleOutput = (data) => {
      xtermRef.current.write(typeof data === 'string' ? data : new Uint8Array(data));
    };

    socket.on('terminal:output', handleOutput);
    return () => socket.off('terminal:output', handleOutput);
  }, [socket]);

  return <div ref={terminalRef} className="h-full w-full" />;
};

export default Terminal;
