for (const level of ["debug", "info", "log", "trace"]) {
  console[level] = () => {};
}
