import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { selectorsFile } from './paths.js';

export const DEFAULT_SELECTORS_PATH = fileURLToPath(new URL('./selectors.default.json', import.meta.url));

export class SelectorConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SelectorConfigError';
  }
}

const TOP_LEVEL_KEYS = [
  'version',
  'paths',
  'sessionCookie',
  'selectButton',
  'itemCheckbox',
  'actionButton',
  'confirmButton',
  'emptyState',
  'errorDialog',
  'errorDialogOk',
];

const MODES = ['comments', 'likes'];

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isLookup(value) {
  return isPlainObject(value) && Object.hasOwn(value, 'css');
}

export function readDefaultSelectors() {
  return JSON.parse(readFileSync(DEFAULT_SELECTORS_PATH, 'utf8'));
}

export function mergeSelectors(base, override) {
  if (!isPlainObject(override)) {
    return override;
  }
  if (isLookup(override)) {
    return override;
  }
  if (!isPlainObject(base)) {
    return mergeSelectors({}, override);
  }

  const result = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (Array.isArray(value) || isLookup(value) || !isPlainObject(value)) {
      result[key] = value;
      continue;
    }
    result[key] = mergeSelectors(isPlainObject(base[key]) ? base[key] : {}, value);
  }
  return result;
}

function validateLookup(lookup, key) {
  if (!isPlainObject(lookup)) {
    throw new SelectorConfigError(`"${key}" must be a lookup object`);
  }
  if (typeof lookup.css !== 'string' || lookup.css.trim() === '') {
    throw new SelectorConfigError(`"${key}.css" must be a non-empty string`);
  }
  if (Object.hasOwn(lookup, 'text') && typeof lookup.text !== 'string') {
    throw new SelectorConfigError(`"${key}.text" must be a string`);
  }
  if (Object.hasOwn(lookup, 'contains') && typeof lookup.contains !== 'string') {
    throw new SelectorConfigError(`"${key}.contains" must be a string`);
  }
}

export function validateSelectors(config) {
  if (!isPlainObject(config)) {
    throw new SelectorConfigError('selector config must be a JSON object');
  }
  if (!Object.hasOwn(config, 'version')) {
    throw new SelectorConfigError('missing key "version"');
  }
  if (config.version !== 1) {
    throw new SelectorConfigError(`unsupported "version": ${JSON.stringify(config.version)} (expected 1)`);
  }

  for (const key of TOP_LEVEL_KEYS) {
    if (!Object.hasOwn(config, key)) {
      throw new SelectorConfigError(`missing key "${key}"`);
    }
  }

  if (!isPlainObject(config.paths)) {
    throw new SelectorConfigError('"paths" must be an object');
  }
  for (const key of ['login', 'comments', 'likes']) {
    if (typeof config.paths[key] !== 'string' || !config.paths[key].startsWith('/')) {
      throw new SelectorConfigError(`"paths.${key}" must be a string starting with "/"`);
    }
  }

  if (typeof config.sessionCookie !== 'string' || config.sessionCookie === '') {
    throw new SelectorConfigError('"sessionCookie" must be a non-empty string');
  }

  validateLookup(config.selectButton, 'selectButton');
  validateLookup(config.itemCheckbox, 'itemCheckbox');
  validateLookup(config.errorDialog, 'errorDialog');
  validateLookup(config.errorDialogOk, 'errorDialogOk');

  if (!isPlainObject(config.actionButton)) {
    throw new SelectorConfigError('"actionButton" must be an object');
  }
  if (!isPlainObject(config.confirmButton)) {
    throw new SelectorConfigError('"confirmButton" must be an object');
  }
  if (!isPlainObject(config.emptyState)) {
    throw new SelectorConfigError('"emptyState" must be an object');
  }

  for (const mode of MODES) {
    validateLookup(config.actionButton[mode], `actionButton.${mode}`);
    validateLookup(config.confirmButton[mode], `confirmButton.${mode}`);

    if (!Array.isArray(config.emptyState[mode])) {
      throw new SelectorConfigError(`"emptyState.${mode}" must be an array of lookups`);
    }
    config.emptyState[mode].forEach((lookup, index) => {
      validateLookup(lookup, `emptyState.${mode}[${index}]`);
    });
  }

  return config;
}

async function readJsonFile(file, { optional = false } = {}) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      if (optional) {
        return null;
      }
      throw new SelectorConfigError(`selector file "${file}" does not exist`);
    }
    throw new SelectorConfigError(`cannot read selector file "${file}": ${error.message}`);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new SelectorConfigError(`selector file "${file}" is not valid JSON: ${error.message}`);
  }
  if (!isPlainObject(data)) {
    throw new SelectorConfigError(`selector file "${file}" must contain a JSON object`);
  }
  return data;
}

export async function loadSelectors({ home, selectorsFile: extraFile } = {}) {
  let merged = readDefaultSelectors();
  const files = [];
  if (home) {
    files.push({ file: selectorsFile(home), optional: true });
  }
  if (extraFile) {
    files.push({ file: extraFile, optional: false });
  }

  for (const { file, optional } of files) {
    const data = await readJsonFile(file, { optional });
    if (data !== null) {
      merged = mergeSelectors(merged, data);
    }
  }

  return validateSelectors(merged);
}
