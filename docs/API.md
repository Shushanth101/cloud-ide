# CloudIDE REST API Specification

This document provides complete documentation for the REST API endpoints of the CloudIDE server.

## Overview
* **Base URL**: `http://localhost:3000/api`
* **Content-Type**: `application/json` (except file export downloads)
* **Authentication**: Endpoints marked with `[Protected]` require a valid JSON Web Token sent in the HTTP `Authorization` header:
  ```http
  Authorization: Bearer <token>
  ```

---

## 1. Authentication Endpoints

### 1.1. Register User
Creates a new user account with hashed password storage.

* **Method**: `POST`
* **Route**: `/api/auth/register`
* **Access**: Public

#### Request Body
```json
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "password": "SecurePassword123"
}
```

#### Responses
* `201 Created`: User successfully created.
  ```json
  {
    "message": "User created successfully"
  }
  ```
* `400 Bad Request`: Missing required fields.
* `409 Conflict`: User with this email already exists.
* `500 Internal Server Error`: Database error.

---

### 1.2. Login User
Authenticates user credentials and issues a signed 7-day JWT.

* **Method**: `POST`
* **Route**: `/api/auth/login`
* **Access**: Public

#### Request Body
```json
{
  "email": "jane@example.com",
  "password": "SecurePassword123"
}
```

#### Responses
* `200 OK`: Successful authentication.
  ```json
  {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
  ```
* `400 Bad Request`: Missing email or password.
* `401 Unauthorized`: Invalid credentials.

---

### 1.3. Verify Protected Session
Checks token validity against the JWT secret.

* **Method**: `GET`
* **Route**: `/api/auth/protected`
* **Access**: Protected (`Bearer <token>`)

#### Responses
* `200 OK`: Token valid.
  ```json
  {
    "message": "You have accessed a protected route",
    "userId": "664c3f87b8d4f4001c23a54b"
  }
  ```
* `401 Unauthorized`: Missing or malformed Authorization header.
* `403 Forbidden`: Expired or invalid token.

---

## 2. Project Management Endpoints

### 2.1. Create Project
Initializes a new project document in MongoDB and creates a dedicated workspace directory on the host filesystem (`./workspaces/<userId>/<projectId>`).

* **Method**: `POST`
* **Route**: `/api/createProject`
* **Access**: Protected

#### Request Body
```json
{
  "projectName": "my-express-app",
  "env": "node"
}
```

#### Supported `env` Values
`node`, `java8`, `java11`, `java17`, `python312`, `jupyter`

#### Responses
* `201 Created`:
  ```json
  {
    "message": "Project created successfully",
    "project": {
      "_id": "664c3fa2b8d4f4001c23a54c",
      "name": "my-express-app",
      "createdBy": "664c3f87b8d4f4001c23a54b",
      "metadata": {
        "env": "node"
      },
      "createdAt": "2026-05-21T06:00:00.000Z",
      "updatedAt": "2026-05-21T06:00:00.000Z"
    }
  }
  ```
* `400 Bad Request`: Missing `projectName` or `env`, or unsupported `env`.
* `409 Conflict`: Project name already exists for this user.

---

### 2.2. List Projects
Retrieves all projects created by the authenticated user.

* **Method**: `GET`
* **Route**: `/api/listProjects`
* **Access**: Protected

#### Responses
* `200 OK`:
  ```json
  {
    "message": "Projects fetched successfully",
    "projects": [
      {
        "_id": "664c3fa2b8d4f4001c23a54c",
        "name": "my-express-app",
        "createdBy": "664c3f87b8d4f4001c23a54b",
        "metadata": {
          "env": "node"
        },
        "createdAt": "2026-05-21T06:00:00.000Z"
      }
    ]
  }
  ```

---

### 2.3. Delete Project
Stops and removes any running Docker containers (standard and Jupyter), recursively deletes the project workspace directory from disk, and removes the MongoDB document.

* **Method**: `DELETE`
* **Route**: `/api/deleteProject`
* **Access**: Protected
* **Query Parameter / Body**: `projectId` (String)

#### Request Query
```http
DELETE /api/deleteProject?projectId=664c3fa2b8d4f4001c23a54c
```

#### Responses
* `200 OK`:
  ```json
  {
    "message": "Project deleted successfully"
  }
  ```
* `400 Bad Request`: Missing or invalid `projectId`.
* `404 Not Found`: Project not found or does not belong to user.

---

## 3. Workspace & Filesystem Endpoints

### 3.1. Get Project File Tree
Recursively reads the workspace directory and returns a structured hierarchical JSON tree.

* **Method**: `GET`
* **Route**: `/api/getProjectFileTree`
* **Access**: Protected
* **Query Parameter**: `projectId` (String, Required)

#### Request Example
```http
GET /api/getProjectFileTree?projectId=664c3fa2b8d4f4001c23a54c
```

#### Responses
* `200 OK`:
  ```json
  {
    "message": "File tree fetched successfully",
    "tree": [
      {
        "name": "src",
        "path": "src",
        "type": "folder",
        "children": [
          {
            "name": "index.js",
            "path": "src/index.js",
            "type": "file"
          }
        ]
      },
      {
        "name": "package.json",
        "path": "package.json",
        "type": "file"
      }
    ]
  }
  ```

---

### 3.2. Get Supported Container Environments
Lists the available development runtime environments configured in the Docker registry.

* **Method**: `GET`
* **Route**: `/api/getContainerEnvironments`
* **Access**: Protected

#### Responses
* `200 OK`:
  ```json
  {
    "environments": [
      "node",
      "java8",
      "java11",
      "java17",
      "python312",
      "jupyter"
    ]
  }
  ```

---

### 3.3. Download Project Archive (.zip)
Compresses and streams the workspace folder as a `.zip` archive on the fly. Ignores bulky dependency and build folders (`node_modules`, `.git`, `dist`, `.next`) while preserving dotfiles.

* **Method**: `GET`
* **Route**: `/api/downloadUserProject` (Alias: `/api/downloadUserWorkSpace`)
* **Access**: Protected
* **Query Parameter**: `projectId` (String, Required)

#### Headers Returned
```http
Content-Type: application/zip
Content-Disposition: attachment; filename="my_express_app.zip"
```

#### Responses
* `200 OK`: Binary ZIP stream.
* `400 Bad Request`: Missing `projectId`.
* `404 Not Found`: Workspace directory does not exist.

---

## 4. Jupyter Specialized Endpoints

### 4.1. Start Jupyter Project
Generates CSP-bypass configuration files, provisions a `jupyter/scipy-notebook` Docker container with authentication disabled, binds the workspace, and returns the direct preview URL.

* **Method**: `POST`
* **Route**: `/api/startJupyterProject`
* **Access**: Protected

#### Request Body
```json
{
  "projectId": "664c3fa2b8d4f4001c23a54c"
}
```

#### Responses
* `200 OK`:
  ```json
  {
    "url": "http://localhost:4001"
  }
  ```
* `400 Bad Request`: Missing or invalid `projectId`.
* `404 Not Found`: Project not found.
* `500 Internal Server Error`: Docker failure during container initialization.
