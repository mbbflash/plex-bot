module.exports = {
  clearMocks: true,
  roots: ['<rootDir>/src', '<rootDir>/tests'],
  collectCoverageFrom: ['src/**/*.ts'],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov'],
  coverageThreshold: {
    global: {
      branches: 45,
      functions: 50,
      lines: 55,
      statements: 55,
    },
  },
  modulePathIgnorePatterns: [
    '<rootDir>/.serverless/',
    '<rootDir>/.claude/worktrees/',
    '<rootDir>/.pnpm-store/',
  ],
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.ts'],
  transform: {
    '^.+\\.ts$': [
      '@swc/jest',
      {
        jsc: { parser: { syntax: 'typescript' }, target: 'es2022' },
        module: { type: 'commonjs' },
      },
    ],
  },
};
