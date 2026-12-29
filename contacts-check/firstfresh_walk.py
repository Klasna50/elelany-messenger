"""Temporary: see first_walk.py"""
import os
WAYS, BEFORE = ["app", "app"], "fresh"
exec(open(os.path.join(os.path.dirname(__file__), "first_walk.py")).read())
