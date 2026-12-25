// Runs as part of the page: "Copy" buttons that use navigator.clipboard don't fire a copy event.
if (window.Clipboard) {
  const tell = (text) => window.dispatchEvent(new CustomEvent('smart-clipboard-copy', { detail: String(text) }));
  const { writeText, write } = Clipboard.prototype;
  Clipboard.prototype.writeText = function (text) {
    const done = writeText.apply(this, arguments);
    done.then(() => tell(text), () => {});
    return done;
  };
  Clipboard.prototype.write = function (items) {
    const done = write.apply(this, arguments);
    done.then(async () => {
      const item = [...items].find(i => i.types.includes('text/plain'));
      if (item) tell(await (await item.getType('text/plain')).text());
    }).catch(() => {});
    return done;
  };
}
