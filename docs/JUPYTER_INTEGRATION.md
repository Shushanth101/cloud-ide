# Jupyter Notebook Integration Specification

CloudIDE provides native support for interactive Python data science and machine learning via embedded Jupyter Notebooks (`jupyter/scipy-notebook`).

---

## 1. Container Configuration & Flags

Jupyter containers require special startup arguments to operate securely inside an iframe:

```javascript
const jupyterOptions = {
    Image: 'jupyter/scipy-notebook:latest',
    Cmd: [
        'start-notebook.sh',
        '--ServerApp.token=""',                      // Disable token for local session
        '--ServerApp.password=""',                   // Disable password prompt
        '--ServerApp.disable_check_xsrf=True',       // Enable cross-origin iframe requests
        '--ServerApp.tornado_settings={"headers":{"Content-Security-Policy":"frame-ancestors *"}}'
    ],
    ExposedPorts: { '8888/tcp': {} },
    HostConfig: {
        PortBindings: {
            '8888/tcp': [{ HostPort: allocatedPort.toString() }]
        },
        Binds: [
            `${safeWorkspacePath}:/home/jovyan/work`
        ]
    }
};
```

---

## 2. Bypassing IFrame Security Restrictions

Standard Jupyter distributions enforce strict HTTP headers blocking iframe embedding (`X-Frame-Options: DENY`). CloudIDE resolves this by:
1. Setting `frame-ancestors *` in the Tornado web server headers.
2. Disabling XSRF checks to allow the parent React application to interact with notebook endpoints.
3. Bind-mounting `./server/workspaces/:userId/:projectId` directly to `/home/jovyan/work`, allowing seamless file sharing between Monaco Editor and Jupyter.
