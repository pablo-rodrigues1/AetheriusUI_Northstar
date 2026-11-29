(function (root) {
  function createFinish(send, setBusy, notify, schedule, cancel) {
    let sequence = 0, pending = null, timer = null;
    function reset() { if (timer !== null) cancel(timer); timer = null; pending = null; setBusy(false); }
    function fail(message) { reset(); notify(message); }
    return {
      start(name) {
        if (pending !== null) return;
        const id = ++sequence;
        pending = id; setBusy(true);
        timer = schedule(() => { if (pending === id) fail('Não foi possível concluir. Tente novamente.'); }, 10000);
        try { if (!send({ type: 'finish', name, id })) fail('Conexão com a criação indisponível. Tente novamente.'); }
        catch (_) { fail('Não foi possível concluir. Tente novamente.'); }
      },
      result(result) {
        if (!result || result.id !== pending) return;
        if (result.status !== 'accepted') fail('Não foi possível concluir. Confira o nome e tente novamente.');
        // accepted means the engine callback ran, not that the menu closed.
        // Keep the watchdog until RaceSex closes and destroys the view.
      },
      reset
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { createFinish };
  else root.AetheriusChargenFinish = { createFinish };
})(typeof window === 'undefined' ? globalThis : window);
