const parts = ['test-start', 'test-middle', 'test-end'];
const key = ['sk', 'ant', ...parts, '1234'].join('-');

module.exports = { parts, key };
