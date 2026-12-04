# Security Policy

## Reporting a Vulnerability

We take the security of Focra seriously. If you believe you have found a security vulnerability, please report it to us as soon as possible.

### How to Report

Please **do not report security vulnerabilities through public GitHub issues**.

Instead, please send an email to security reporting contact or open a confidential security advisory on GitHub:

1. Go to the repository's **Security** tab.
2. Click **Report a vulnerability**.
3. Provide detailed steps to reproduce the issue, including system environment, version, and potential impact.

### Security Architecture

Focra implements defensive measures in Electron:
- **Context Isolation** is enforced.
- **Node.js Integration** is disabled in renderer web contexts.
- **IPC Handler Validation** verifies types and bounds of all inputs.
- **Token-Based File Writes**: Save file dialogs generate time-bounded UUID tokens in the main process to authorize file write operations.
