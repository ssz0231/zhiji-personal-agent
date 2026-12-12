import logging

import uvicorn
from pydantic import ValidationError

logging.basicConfig(level=logging.INFO, format='%(asctime)s %(name)s %(message)s')

from app import create_app
from config import Settings

if __name__ == '__main__':
    try:
        settings = Settings()
        application = create_app(settings)
    except ValidationError:
        raise SystemExit('后端配置不完整。请先运行 configure.py 或在本机 services/api/.env 配置访问令牌及模型密钥。') from None
    uvicorn.run(application, host='127.0.0.1', port=settings.api_port, access_log=False)
