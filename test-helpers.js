// test-helpers.js
function mockReq({ method = 'GET', body = {}, query = {}, headers = {} } = {}) {
  return { method, body, query, headers };
}

function mockRes() {
  const res = {
    statusCode: 200,
    _json: null,
    _ended: false,
    status(code) { this.statusCode = code; return this; },
    json(data) { this._json = data; return this; },
    setHeader() { return this; },
    end() { this._ended = true; return this; },
    send(body) { this._body = body; return this; },
  };
  return res;
}

module.exports = { mockReq, mockRes };
