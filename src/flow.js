import { parse } from 'yaml';

/** Every action a flow can use, with the type of its shorthand value. */
export const ACTIONS = {
  install: 'path',
  launch: 'app',
  open: 'url',
  tap: 'text',
  type: 'text',
  key: 'key',
  swipe: 'direction',
  back: null,
  home: null,
  wait: 'ms',
  waitFor: 'text',
  assertVisible: 'text',
  assertNotVisible: 'text',
  screenshot: 'name',
  tree: null,
};

const DIRECTIONS = ['up', 'down', 'left', 'right'];

/** Turn `tap: Login`, `{tap: {id: x}}` or `back` into `{action, ...params}`. */
export function normalizeStep(step, index = 0) {
  const where = `step ${index + 1}`;
  let action;
  let value;
  if (typeof step === 'string') action = step;
  else if (step && typeof step === 'object' && !Array.isArray(step)) {
    if (typeof step.action === 'string') ({ action, ...value } = step);
    else {
      const keys = Object.keys(step);
      if (keys.length !== 1) throw new Error(`${where}: expected one action, got ${keys.length}`);
      [action] = keys;
      value = step[action];
    }
  } else throw new Error(`${where}: must be an action name or an object`);

  if (!Object.hasOwn(ACTIONS, action)) {
    throw new Error(`${where}: unknown action "${action}". Use one of: ${Object.keys(ACTIONS).join(', ')}`);
  }
  const main = ACTIONS[action];
  const params = value && typeof value === 'object' ? { ...value } : value == null ? {} : { [main]: value };
  if (value != null && typeof value !== 'object' && !main) throw new Error(`${where}: ${action} takes no value`);

  const isSelector = ['tap', 'waitFor', 'assertVisible', 'assertNotVisible'].includes(action);
  if (isSelector) {
    const hasPoint = action === 'tap' && Number.isFinite(params.x) && Number.isFinite(params.y);
    if (params.text != null) params.text = String(params.text);
    if (params.id != null) params.id = String(params.id);
    if (!params.text && !params.id && !hasPoint) {
      throw new Error(`${where}: ${action} needs text or id${action === 'tap' ? ', or x and y' : ''}`);
    }
  } else if (action === 'wait') {
    if (!(Number.isFinite(params.ms) && params.ms >= 0)) throw new Error(`${where}: wait needs milliseconds`);
  } else if (action === 'swipe') {
    if (!DIRECTIONS.includes(params.direction)) throw new Error(`${where}: swipe needs ${DIRECTIONS.join(', ')}`);
  } else if (main && action !== 'screenshot') {
    if (params[main] == null || params[main] === '') throw new Error(`${where}: ${action} needs ${main}`);
    params[main] = String(params[main]);
  }
  return { action, ...params };
}

/** Parse a flow from YAML/JSON text, a list of steps, or `{target, device, steps}`. */
export function parseFlow(source) {
  const raw = typeof source === 'string' ? parse(source) : source;
  const flow = Array.isArray(raw) ? { steps: raw } : raw;
  if (!flow || !Array.isArray(flow.steps) || flow.steps.length === 0) {
    throw new Error('a flow needs a list of steps');
  }
  return { ...flow, steps: flow.steps.map(normalizeStep) };
}
