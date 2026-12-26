"""Live TCP end-to-end verification using the official MCP Python SDK Streamable HTTP client."""

from __future__ import annotations

import asyncio
import json

import httpx
import httpx2
from mcp.client.session import ClientSession
from mcp.client.streamable_http import streamable_http_client

BASE_URL = "http://127.0.0.1:8000"
MCP_URL = f"{BASE_URL}/mcp"


async def main() -> None:
    async with httpx.AsyncClient(timeout=20.0) as rest:
        # 1. Health check
        h = await rest.get(f"{BASE_URL}/health")
        h.raise_for_status()
        print("HEALTH:", h.json())

        # 2. Mint fresh eval token
        tr = await rest.post(
            f"{BASE_URL}/api/eval/token",
            json={"diet": "veg", "allergens": ["peanuts"], "city": "Bengaluru", "budget": 500},
        )
        tr.raise_for_status()
        token = tr.json()["token"]
        print("EVAL TOKEN minted:", token[:10] + "...")

        # 3. Verify unauthenticated MCP call returns 401
        bad = await rest.post(MCP_URL, json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
        assert bad.status_code == 401, f"Expected 401, got {bad.status_code}"
        print("UNAUTH MCP CHECK: 401 OK")

        # 4. Verify SSE streaming chat works end-to-end
        sse_events = []
        async with rest.stream(
            "POST",
            f"{BASE_URL}/api/chat/stream",
            headers={"Authorization": f"Bearer {token}"},
            json={"message": "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian"},
        ) as sresp:
            assert sresp.status_code == 200
            async for line in sresp.aiter_lines():
                if line.startswith("event:"):
                    sse_events.append(line[6:].strip())
        print("SSE STREAM EVENTS:", {e: sse_events.count(e) for e in set(sse_events)})
        await rest.delete(f"{BASE_URL}/api/cart", headers={"Authorization": f"Bearer {token}"})

    # 5. Connect via OFFICIAL MCP Python SDK Streamable HTTP ClientSession!
    async with httpx2.AsyncClient(
        headers={"Authorization": f"Bearer {token}"},
        timeout=20.0,
    ) as mcp_http:
        async with streamable_http_client(MCP_URL, http_client=mcp_http) as (read_stream, write_stream):
            async with ClientSession(read_stream, write_stream) as session:
                init_result = await session.initialize()
                print("MCP INIT:", init_result.server_info.name, init_result.server_info.version)

                tools_res = await session.list_tools()
                names = sorted(t.name for t in tools_res.tools)
                print("MCP TOOLS (8):", names)
                assert names == [
                    "add_to_cart",
                    "cancel_order",
                    "get_menu",
                    "place_order",
                    "preview_order",
                    "search_restaurants",
                    "track_order",
                    "view_cart",
                ]

                sr = await session.call_tool("search_restaurants", {"city": "Bengaluru", "limit": 3})
                print("search_restaurants ok:", not getattr(sr, "is_error", getattr(sr, "isError", False)), sr.content[0].text[:120] if sr.content else "")

                gm = await session.call_tool("get_menu", {"restaurant_id": "R001"})
                assert "D0001" in gm.content[0].text
                print("get_menu(R001) contains D0001: True")

                ac = await session.call_tool("add_to_cart", {"dish_id": "D0001", "quantity": 1})
                assert "R001" in ac.content[0].text
                print("add_to_cart(D0001): OK")

                vc = await session.call_tool("view_cart", {})
                vc_data = json.loads(vc.content[0].text)
                print("view_cart item_count:", vc_data["item_count"], "total:", vc_data["charges"]["grand_total"])

                pv = await session.call_tool("preview_order", {})
                pv_data = json.loads(pv.content[0].text)
                cid = pv_data["confirmation_id"]
                print("preview_order confirmation_id:", cid[:14] + "...")

                # Invalid confirmation check over MCP
                bad_po = await session.call_tool("place_order", {"confirmation_id": "cfm_wrong_token"})
                assert '"ok": false' in bad_po.content[0].text.lower() or '"ok":false' in bad_po.content[0].text.lower()
                print("place_order(invalid) blocked: True")

                # Valid confirmation
                po = await session.call_tool("place_order", {"confirmation_id": cid})
                po_data = json.loads(po.content[0].text)
                oid = po_data["order_id"]
                print("place_order:", oid, po_data["status"])

                # Replay check over MCP
                rep = await session.call_tool("place_order", {"confirmation_id": cid})
                rep_data = json.loads(rep.content[0].text)
                assert rep_data["ok"] is False and rep_data["error_code"] == "CONFIRMATION_REUSED"
                print("place_order(replay) blocked:", rep_data["error_code"])

                # Track & Cancel over MCP
                tr_res = await session.call_tool("track_order", {"order_id": oid})
                print("track_order:", json.loads(tr_res.content[0].text)["status"])

                ca_res = await session.call_tool("cancel_order", {"order_id": oid, "reason": "Live MCP test cleanup"})
                print("cancel_order:", json.loads(ca_res.content[0].text)["status"])

    print("ALL LIVE MCP CHECKS PASSED!")


if __name__ == "__main__":
    asyncio.run(main())
