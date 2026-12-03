module.exports = async function shutdown() {
  try {
    await fetch('http://127.0.0.1:5011/__test_stop', { method:'POST' });
    await new Promise(resolve => setTimeout(resolve, 700));
  } catch {
    // The test runner still terminates a server that failed before startup.
  }
};
