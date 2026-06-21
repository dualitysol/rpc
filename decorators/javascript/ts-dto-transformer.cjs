const path = require('node:path');
const { compileFile } = require('./dto.js');

function shouldCompile(fileName) {
  return fileName.endsWith('.dto.example.ts') || fileName.endsWith('.dto.example.js');
}

function transformer(_program, _pluginConfig) {
  return (_context) => {
    return (sourceFile) => {
      const fileName = sourceFile.fileName;
      if (shouldCompile(fileName)) {
        const normalized = path.resolve(fileName);
        const output = normalized.replace('.example.ts', '.ts').replace('.example.js', '.js');
        compileFile(normalized, output);
      }
      return sourceFile;
    };
  };
}

module.exports = transformer;
module.exports.default = transformer;
