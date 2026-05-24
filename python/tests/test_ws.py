from __future__ import annotations

from vego_iot_sdk.ws import _build_ws_url


def test_build_ws_url_uses_root_ws_without_token() -> None:
    url = _build_ws_url(
        "https://app.iot.vego.sa",
        kinds=["location"],
    )

    assert url == "wss://app.iot.vego.sa/ws?subscribe=location"
    assert "token=" not in url


def test_build_ws_url_supports_device_twin_subscription() -> None:
    url = _build_ws_url(
        "https://app.iot.vego.sa",
        kinds=["device_twin.reported.patch"],
    )

    assert url == "wss://app.iot.vego.sa/ws?subscribe=device_twin.reported.patch"


def test_build_ws_url_leaves_multi_kind_filter_local() -> None:
    url = _build_ws_url(
        "https://app.iot.vego.sa",
        kinds=["location", "alarm"],
    )

    assert url == "wss://app.iot.vego.sa/ws"
