for (const route of ["live", "ready"]) {
  try {
    const response = await fetch(`http://127.0.0.1:3000/api/health/${route}`, {
      signal: AbortSignal.timeout(5000),
    });
    console.log(route, response.status);
    if (!response.ok) process.exitCode = 1;
  } catch {
    console.error(route, "unreachable");
    process.exitCode = 1;
  }
}
