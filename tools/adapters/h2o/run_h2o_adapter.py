"""Windows-friendly command entry point for the H2O adapter."""

from convert_h2o import main


# Deliberately call main at module execution time. Some local Python launcher
# configurations have failed to enter convert_h2o.py's guarded entry point,
# while imports work normally.
raise SystemExit(main())
