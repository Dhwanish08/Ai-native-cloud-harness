"""FastAPI application entrypoint for the AI coding harness."""

from dotenv import load_dotenv
from fastapi import FastAPI

from controller import router

load_dotenv()

app = FastAPI(title="AI Coding Harness", version="0.1.0")
app.include_router(router)
