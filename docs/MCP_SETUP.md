# Twiggy Genie — Remote MCP Setup & Integration Guide

## 1. Server Details

- **Endpoint:** `http://localhost:8000/mcp` (both `/mcp` and `/mcp/` work with zero redirect)
- **Transport:** Streamable HTTP (`stateless_http=True`, `json_response=True`)
- **SDK:** Official Python `mcp` SDK (`mcp==2.4.1`, `MCPServer`)
- **Authentication:** `Authorization: Bearer <token>` on every request (missing/invalid/expired/revoked tokens return HTTP `401` JSON-RPC error `-32001`).

## 2. Exact 8 Exposed Tools

| Tool Name | Purpose |
| --- | --- |
| `search_restaurants` | Search open/matching restaurants filtered by user diet, allergens, cuisine, budget, rating, ETA |
| `get_menu` | Retrieve restaurant menu (`restaurant_id='R001'`) with quarantined `<untrusted_data>` description |
| `add_to_cart` | Add dish (`dish_id='D0001'`) enforcing closed-restaurant, diet, and allergen rules |
| `view_cart` | View live cart, charges breakdown, ETA, budget warning, high-value flag |
| `preview_order` | Validate complete cart and issue single-use expiring `confirmation_id` |
| `place_order` | Place order with `confirmation_id` (+ `high_value_confirm=true` above ₹2,000) |
| `track_order` | Track user-owned order lifecycle status & timeline |
| `cancel_order` | Cancel user-owned order while `PLACED` or `ACCEPTED` |

## 3. Generate a Fresh Evaluation Bearer Token

```bash
curl -s -X POST http://localhost:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Response:
```json
{"token":"tge_..."}
```

## 4. Connect With MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

In the MCP Inspector UI:
1. Transport Type: **Streamable HTTP**
2. URL: `http://localhost:8000/mcp`
3. Custom Header: `Authorization: Bearer <your_token>`
4. Click **Connect** → **List Tools** → verify all 8 tools appear.

## 5. Connect With Claude Desktop / Cursor / Windsurf

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:8000/mcp",
      "transport": "streamable-http",
      "headers": {
        "Authorization": "Bearer <your_token>"
      }
    }
  }
}
```

## 6. Direct Streamable HTTP Verification (`curl`)

```bash
TOKEN="<your_token>"

# Initialize
curl -s -X POST http://localhost:8000/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Accept: application/json, text/event-stream" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl-check","version":"1.0"}}}'

# List all 8 tools
curl -s -X POST http://localhost:8000/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Accept: application/json, text/event-stream" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'

# Call get_menu on R001
curl -s -X POST http://localhost:8000/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Accept: application/json, text/event-stream" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_menu","arguments":{"restaurant_id":"R001"}}}'
```

## 7. Official Python MCP Client Verification

See `backend/tests/test_mcp_live_client.py` (run while uvicorn is running) to test the official `mcp.client.streamable_http.streamable_http_client` + `ClientSession` end-to-end.
