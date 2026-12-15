import { startTimeHere } from '../lib/start';
import { DEFAULT_SETTINGS } from '../lib/settings';

startTimeHere(() => ({ ...DEFAULT_SETTINGS }));
