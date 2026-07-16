module.exports = {
  clearMocks: true,
  collectCoverageFrom: ['index.js', 'modules/**/*.js'],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov'],
  coverageThreshold: {
    global: {
      branches: 0,
      functions: 3,
      lines: 3,
      statements: 3,
    },
  },
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.js'],
};
