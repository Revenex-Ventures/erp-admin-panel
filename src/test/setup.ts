import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

// The first render in a file pays a cold-start cost; the default 1s findBy timeout is too tight.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => cleanup());
