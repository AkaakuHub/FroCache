mergeInto(LibraryManager.library, {
  FroCacheNetworkStart: function () {
    performance.clearResourceTimings();
    return performance.now();
  },

  FroCacheTransferSize: function (url, from) {
    var timings = performance.getEntriesByName(UTF8ToString(url), 'resource');
    for (var i = timings.length - 1; i >= 0; i--) {
      if (timings[i].startTime >= from) {
        return timings[i].transferSize === 0 ? 0 : timings[i].encodedBodySize;
      }
    }
    return -1;
  },

  FroCacheReport: function (json) {
    window.dispatchEvent(new CustomEvent('frocache-unity', { detail: JSON.parse(UTF8ToString(json)) }));
  },

  FroCacheGameReport: function (json) {
    window.dispatchEvent(new CustomEvent('frocache-unity-game', { detail: JSON.parse(UTF8ToString(json)) }));
  }
});
