#!/usr/bin/env node
import { program } from 'commander';

import { runLinting } from './lint.js';

const params = program
  .option('-c, --config-modifier <path>')
  .option('-d, --directory [path]')
  .option('-o, --output-file [path]')
  .option('-r, --output-file-format [format]')
  .option('-f, --fix')
  .option('-s, --skip-stylelint')
  .parse(process.argv)
  .opts();

await runLinting(params);
