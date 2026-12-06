import { useLayoutEffect, useRef } from 'react';
import MonacoEditor, { type BeforeMount, type OnMount } from '@monaco-editor/react';
import type { editor } from 'monaco-editor';
import omni from '@/assets/monaco-omni.json';

const theme = omni as editor.IStandaloneThemeData;

// Omni's syntax colors on the terminal palette.
const defineTheme: BeforeMount = monaco => {
  monaco.editor.defineTheme('tester', {
    ...theme,
    colors: {
      ...theme.colors,
      'editor.background': '#000000',
      'editorGutter.background': '#000000',
      'editor.lineHighlightBackground': '#000000',
      'editor.lineHighlightBorder': '#00000000',
      'editorCursor.foreground': '#ff5e00',
      'editor.selectionBackground': '#ff5e0040',
      'scrollbar.shadow': '#00000000',
      'scrollbarSlider.background': '#ff5e008c',
      'scrollbarSlider.hoverBackground': '#ff5e00',
      'scrollbarSlider.activeBackground': '#ff7a2e'
    }
  });
};

type EditorProps = {
  value: string;
  onChange: (value: string) => void;
  /** ⌘/Ctrl + Enter. */
  onSubmit: () => void;
  /** Alt + ↑ (older, -1) / Alt + ↓ (newer, +1). */
  onHistory: (step: -1 | 1) => void;
};

export function Editor({ value, onChange, onSubmit, onHistory }: EditorProps) {
  // Monaco keeps the first command callbacks, so route them through a ref.
  const handlers = useRef({ onSubmit, onHistory });
  useLayoutEffect(() => {
    handlers.current = { onSubmit, onHistory };
  });

  // addAction, not addCommand: commands bind to the last editor created when
  // several are on the page, actions stay scoped to their own editor.
  const onMount: OnMount = (instance, monaco) => {
    const { KeyMod, KeyCode } = monaco;
    instance.addAction({
      id: 'tester.send',
      label: 'Enviar mensagem',
      keybindings: [KeyMod.CtrlCmd | KeyCode.Enter],
      run: () => handlers.current.onSubmit()
    });
    instance.addAction({
      id: 'tester.history.older',
      label: 'Mensagem anterior do histórico',
      keybindings: [KeyMod.Alt | KeyCode.UpArrow],
      run: () => handlers.current.onHistory(-1)
    });
    instance.addAction({
      id: 'tester.history.newer',
      label: 'Próxima mensagem do histórico',
      keybindings: [KeyMod.Alt | KeyCode.DownArrow],
      run: () => handlers.current.onHistory(1)
    });
  };

  return (
    <MonacoEditor
      language='json'
      theme='tester'
      value={value}
      beforeMount={defineTheme}
      onMount={onMount}
      onChange={next => onChange(next ?? '')}
      loading={<span className='text-dim'>carregando editor…</span>}
      options={{
        minimap: { enabled: false },
        renderLineHighlight: 'none',
        fontSize: 13,
        lineHeight: 20,
        fontFamily: 'Geist Mono Variable, Menlo, monospace',
        fontLigatures: false,
        lineNumbers: 'off',
        glyphMargin: false,
        folding: false,
        lineDecorationsWidth: 4,
        padding: { top: 6, bottom: 6 },
        scrollbar: { verticalScrollbarSize: 6, horizontalScrollbarSize: 6, useShadows: false },
        scrollBeyondLastLine: false,
        overviewRulerLanes: 0,
        bracketPairColorization: { enabled: true },
        wordWrap: 'on',
        tabSize: 2,
        suggestOnTriggerCharacters: false,
        automaticLayout: true
      }}
    />
  );
}
