// Catálogo de componentes (Ladle). Tema único claro (PRD D34): sem alternância de tema nem RTL.
export default {
  stories: 'src/**/*.stories.tsx',
  outDir: 'dist/catalogo',
  defaultStory: 'fundamentos--tokens--cores',
  addons: {
    theme: { enabled: false, defaultState: 'light' },
    rtl: { enabled: false },
    a11y: { enabled: true },
  },
};
