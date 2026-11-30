module.exports = {
  testEnvironment: 'node',
  transform: {
    '^.+\\.[jt]sx?$': ['babel-jest', { presets: ['babel-preset-expo'] }],
  },
  transformIgnorePatterns: ['node_modules/(?!(expo|@expo)/)'],
  testMatch: ['**/tests/supabase.integration.test.ts', '**/tests/supabase.rls.integration.test.ts'],
  clearMocks: true,
};
