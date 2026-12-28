import pytest

import rate_limit
import response_cache


@pytest.fixture(autouse=True)
def _fresh_response_cache():
    # Tests swap in different fake databases for the same public URL;
    # never let one test's cached answer leak into the next.
    response_cache.clear()
    yield
    response_cache.clear()


@pytest.fixture(autouse=True)
def _fresh_rate_limits():
    # Every test client calls from the same address; don't let one
    # test's requests count against the next one's limit.
    rate_limit.reset()
    yield
    rate_limit.reset()
