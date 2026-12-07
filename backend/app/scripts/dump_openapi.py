"""Print the OpenAPI schema (used by the frontend's `npm run gen:api`)."""

import json

from app.main import app

print(json.dumps(app.openapi(), ensure_ascii=False, indent=1))
