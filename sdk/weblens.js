/**
 * WebLens Browser SDK — ~2 KB, zero dependencies.
 *
 * Inject via <script> tag:
 *   <script src="http://bridge:8080/weblens.js" data-room="myapp-dev"></script>
 *
 * Or configure via global:
 *   window.__WEBLENS__ = { server: "ws://bridge:8080", room: "myapp-dev" };
 */
(function () {
  "use strict";

  // ── Config ──

  var script = document.currentScript;
  var config = window.__WEBLENS__ || {};
  var room = config.room || (script && script.getAttribute("data-room")) || "default";
  var token = config.token || (script && script.getAttribute("data-token")) || "";

  // Derive WebSocket URL from script src or explicit config
  var serverUrl = config.server;
  if (!serverUrl && script && script.src) {
    var url = new URL(script.src);
    serverUrl = (url.protocol === "https:" ? "wss://" : "ws://") + url.host;
  }
  if (!serverUrl) {
    serverUrl = "ws://localhost:8080";
  }

  // ── State ──

  var ws = null;
  var reconnectDelay = 1000;
  var maxReconnectDelay = 30000;
  var originalConsole = {};

  // ── Connect ──

  function connect() {
    try {
      ws = new WebSocket(serverUrl);
    } catch (e) {
      scheduleReconnect();
      return;
    }

    ws.onopen = function () {
      reconnectDelay = 1000; // reset on success

      ws.send(JSON.stringify({
        type: "register",
        role: "client",
        room: room,
        token: token,
        meta: {
          ua: navigator.userAgent,
          url: location.href,
          viewport: {
            width: window.innerWidth,
            height: window.innerHeight,
          },
        },
      }));
    };

    ws.onmessage = function (event) {
      var msg;
      try {
        msg = JSON.parse(event.data);
      } catch (e) {
        return;
      }

      if (msg.type === "evaluate") {
        handleEvaluate(msg);
      }
    };

    ws.onclose = function () {
      scheduleReconnect();
    };

    ws.onerror = function () {
      // onclose will fire after onerror
    };
  }

  function scheduleReconnect() {
    setTimeout(function () {
      reconnectDelay = Math.min(reconnectDelay * 1.5, maxReconnectDelay);
      connect();
    }, reconnectDelay);
  }

  // ── Evaluate handler ──

  function handleEvaluate(msg) {
    var result;
    var error;

    try {
      // Use indirect eval to execute in global scope
      result = (0, eval)(msg.code);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }

    // Handle promises
    if (result && typeof result === "object" && typeof result.then === "function") {
      result.then(
        function (resolved) {
          sendResult(msg.id, resolved, undefined);
        },
        function (rejected) {
          sendResult(msg.id, undefined, rejected instanceof Error ? rejected.message : String(rejected));
        }
      );
    } else {
      sendResult(msg.id, result, error);
    }
  }

  function sendResult(id, data, error) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    var msg = { type: "result", id: id, data: data };
    if (error) msg.error = error;
    try {
      ws.send(JSON.stringify(msg));
    } catch (e) {
      // connection lost
    }
  }

  // ── Console forwarding ──

  var levels = ["log", "warn", "error", "info", "debug"];

  levels.forEach(function (level) {
    originalConsole[level] = console[level];

    console[level] = function () {
      // Call original
      originalConsole[level].apply(console, arguments);

      // Forward to bridge
      if (!ws || ws.readyState !== WebSocket.OPEN) return;

      var args = [];
      for (var i = 0; i < arguments.length; i++) {
        try {
          // Serialize safely — objects become JSON, rest as strings
          var arg = arguments[i];
          if (arg === undefined) {
            args.push("undefined");
          } else if (arg instanceof Error) {
            args.push({ __error: true, message: arg.message, stack: arg.stack });
          } else if (typeof arg === "object") {
            args.push(JSON.parse(JSON.stringify(arg)));
          } else {
            args.push(arg);
          }
        } catch (e) {
          args.push("[unserializable]");
        }
      }

      try {
        ws.send(JSON.stringify({
          type: "console",
          level: level,
          args: args,
        }));
      } catch (e) {
        // connection lost
      }
    };
  });

  // ── Start ──

  connect();
})();
