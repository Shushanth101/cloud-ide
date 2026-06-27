import { useState, useEffect, useRef } from 'react';
import MonacoEditor from '@monaco-editor/react';

const Editor = ({ path, initialContent, onSave, onContentChange }) => {
  const [content, setContent] = useState(initialContent);
  const editorRef = useRef(null);
  const viewStatesRef = useRef({});
  const prevPathRef = useRef(path);

  const pathRef = useRef(path);
  const onSaveRef = useRef(onSave);

  useEffect(() => {
    pathRef.current = path;
    onSaveRef.current = onSave;
  }, [path, onSave]);

  useEffect(() => {
    // Save view state for previous path
    if (editorRef.current && prevPathRef.current && prevPathRef.current !== path) {
      viewStatesRef.current[prevPathRef.current] = editorRef.current.saveViewState();
    }

    setContent(initialContent);
    prevPathRef.current = path;

    // Restore view state for new path
    if (editorRef.current && viewStatesRef.current[path]) {
      const timer = setTimeout(() => {
        if (editorRef.current && viewStatesRef.current[path] && pathRef.current === path) {
          editorRef.current.restoreViewState(viewStatesRef.current[path]);
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [initialContent, path]);

  const handleEditorChange = (value) => {
    const newValue = value || '';
    setContent(newValue);
    onContentChange(path, newValue);
  };

  const handleEditorMount = (editor, monaco) => {
    editorRef.current = editor;

    if (viewStatesRef.current[pathRef.current]) {
      editor.restoreViewState(viewStatesRef.current[pathRef.current]);
    }

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      onSaveRef.current(pathRef.current, editor.getValue());
    });
  };

  const getLanguage = (filename) => {
    if (filename.endsWith('.js') || filename.endsWith('.jsx')) return 'javascript';
    if (filename.endsWith('.ts') || filename.endsWith('.tsx')) return 'typescript';
    if (filename.endsWith('.json')) return 'json';
    if (filename.endsWith('.css')) return 'css';
    if (filename.endsWith('.html')) return 'html';
    if (filename.endsWith('.md')) return 'markdown';
    return 'plaintext';
  };

  return (
    <div className="h-full w-full">
      <MonacoEditor
        height="100%"
        language={getLanguage(path)}
        theme="vs-dark"
        value={content}
        onChange={handleEditorChange}
        onMount={handleEditorMount}
        options={{
          minimap: { enabled: false },
          fontSize: 14,
          wordWrap: 'on',
          scrollBeyondLastLine: false,
          padding: { top: 16 },
        }}
      />
    </div>
  );
};

export default Editor;
