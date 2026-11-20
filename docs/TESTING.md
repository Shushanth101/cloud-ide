# Testing Strategy & Quality Assurance

This document defines testing methodologies, test suits, and quality assurance workflows for **CloudIDE**.

---

## 1. Backend REST API Tests (Jest & Supertest)

API endpoints are tested against an in-memory MongoDB instance (`mongodb-memory-server`):

```bash
# Run backend test suite
cd server
npm test
```

### Coverage Goals:
- User registration and password hashing validation (`bcrypt`).
- JWT token signing, verification, and expiration handling.
- Workspace creation, folder sanitization, and `getSafePath` boundary checks.
- Zip archive streaming integrity.

---

## 2. WebSocket Protocol Testing

Socket.IO events are tested using `socket.io-client` test fixtures:
- Container attach stream verification.
- Mock terminal input and binary output loopback.
- Chokidar file change event dispatch timing.

---

## 3. Frontend Unit & Integration Tests (Vitest & RTL)

Client-side testing covers:
- Monaco Editor buffer synchronization and language mode switching.
- File tree navigation, folder expansion, and context menu actions.
- Auth context session state persistence in `localStorage`.
