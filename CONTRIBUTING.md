# Contributing to CloudIDE

Thank you for your interest in contributing to **CloudIDE**! We welcome contributions from developers of all skill levels. This document outlines our development workflow, standards, and submission guidelines.

---

## 1. Code of Conduct

We are committed to providing a welcoming, inclusive, and harassment-free environment. All contributors and maintainers are expected to:
* Be respectful and considerate in all communications.
* Welcome diverse perspectives and constructive feedback.
* Focus on code quality, security, and collaborative problem-solving.

---

## 2. Getting Started

### 2.1. Fork & Clone
1. Fork the repository on GitHub: `https://github.com/Shushanth101/cloud-ide`.
2. Clone your fork locally:
   ```bash
   git clone https://github.com/<your-username>/cloud-ide.git
   cd cloud-ide
   ```
3. Add the upstream remote:
   ```bash
   git remote add upstream https://github.com/Shushanth101/cloud-ide.git
   ```

### 2.2. Setting Up the Development Environment
Follow the instructions in [docs/SETUP.md](file:///e:/cloudide/docs/SETUP.md) to install dependencies for both the `client` and `server`, configure `.env`, and start the Docker daemon.

---

## 3. Branching Strategy

Always create a new branch from `main` for your work. Use clear, descriptive branch names:

* **Feature Branches**: `feat/terminal-shortcuts`, `feat/python-debugger`
* **Bug Fixes**: `fix/socket-reconnect-loop`, `fix/path-traversal-edge-case`
* **Documentation**: `docs/add-deployment-guide`, `docs/update-api-specs`

```bash
git checkout -b feat/your-feature-name
```

---

## 4. Git Commit Message Conventions

We follow the [Conventional Commits](https://www.conventionalcommits.org/) specification. Commit messages should be structured as follows:

```text
<type>(<scope>): <short description>

[optional body providing more context]
```

### Common Types:
* **`feat`**: A new feature for the user or API.
* **`fix`**: A bug fix.
* **`docs`**: Documentation-only changes.
* **`refactor`**: Code changes that neither fix a bug nor add a feature.
* **`test`**: Adding or updating tests.
* **`chore`**: Build system, dependency updates, or tool configurations.

### Examples:
```text
feat(terminal): add support for custom color themes in xterm.js
fix(auth): correctly clear localStorage token on 401 response
docs(container): add resource limit documentation for Dockerode
```

---

## 5. Coding & Style Standards

* **JavaScript / Node.js**:
  * Write clean, modular CommonJS modules on the server and ES modules on the client.
  * Always sanitize user paths using `getSafePath()` when accessing the filesystem.
  * Use descriptive variable and function names.
* **React / Frontend**:
  * Functional components with hooks (`useState`, `useEffect`, `useContext`).
  * Style with utility classes using Tailwind CSS.
  * Keep components small and decoupled (e.g. `Editor.jsx`, `Terminal.jsx`, `FileExplorer.jsx`).
* **Linting & Formatting**:
  * Run `npm run lint` in the `client/` folder to check for lint errors before committing.
  * Ensure `npm run build --prefix client` succeeds without errors.

---

## 6. Pull Request (PR) Checklist

Before opening a Pull Request, please ensure:

- [ ] Your branch is up to date with `upstream/main` (`git fetch upstream && git rebase upstream/main`).
- [ ] Dependencies install cleanly and there are no new warnings.
- [ ] Client builds cleanly: `npm run build --prefix client`.
- [ ] Server syntax is valid: `node --check server/index.js`.
- [ ] Security boundaries (e.g., path traversal, Docker privileges) are preserved.
- [ ] PR title adheres to the Conventional Commits format.
- [ ] PR description explains the problem, the solution, and includes testing notes or screenshots.

---

## 7. Reporting Issues

If you find a bug or have a feature suggestion, please open an Issue on GitHub:
* Use a clear, descriptive title.
* Include steps to reproduce the issue (OS, Node version, Docker version, browser).
* Attach relevant server console logs or browser developer tools errors.
