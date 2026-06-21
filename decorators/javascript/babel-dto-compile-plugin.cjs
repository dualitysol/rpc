const path = require('node:path');
const { compileFile } = require('./dto.js');

module.exports = function dtoCompilePlugin() {
  return {
    name: 'layra-dto-compile-plugin',
    visitor: {
      Program(programPath, state) {
        const filename = state.file && state.file.opts ? state.file.opts.filename : '';
        if (!filename) return;

        if (filename.endsWith('.dto.example.ts') || filename.endsWith('.dto.example.js')) {
          const output = filename.replace('.example.ts', '.ts').replace('.example.js', '.js');
          compileFile(path.resolve(filename), path.resolve(output));
        }

        // Keep original source unchanged; this plugin only performs side-effect codegen.
        programPath.skip();
      },
    },
  };
};
