module.exports = {
  '*.{js,ts}': [
    'oxlint --fix --max-warnings 0',
    'prettier --write',
    'jest --bail --findRelatedTests --runInBand --passWithNoTests',
  ],
  '*.{json,md,yml,yaml}': 'prettier --write',
};
