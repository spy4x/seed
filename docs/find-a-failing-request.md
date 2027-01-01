# Find a failing request

Get from an error a person saw to every log line of that request.

You need:

- The error answer, or its headers.
- A shell in the project's folder, on the machine that runs it.

## Steps

1. Take the request id: `error.requestId` in the answer's body, else the `x-request-id` response
   header. A body looks like this ([API errors](api-errors.md)):

   ```json
   {
     "error": {
       "code": "internal",
       "message": "Request failed",
       "requestId": "0195f0b4-3c1e-7a00-8000-0000000000aa"
     }
   }
   ```

2. Keep it in your shell:

   ```sh
   id=0195f0b4-3c1e-7a00-8000-0000000000aa
   ```

3. Search the logs with the command for your setup, below.

## On your machine

```sh
deno task compose logs --no-log-prefix api worker | grep "$id"
```

This also works on a server. It reads only the containers that run now, so a deploy that replaced
a container took its lines with it. Docker also drops the oldest lines of a container that logs a
lot.

## On a server

The query is the same for both stores. Change `app` to your project name: as `PROJECT` has it for
the bundled store, in lower case for a shared one.

The bundled store (`monitoring` profile, [Monitoring](stack.md#monitoring)):

```sh
deno task compose exec -T vector wget -qO- \
  --post-data "query=project:app _time:14d (\"$id\" or requestId:\"$id\") | sort by (_time)" \
  http://victorialogs:9428/select/logsql/query
```

A shared store on the same host ([Shared stack](stack.md#shared-stack-on-the-same-host)):

```sh
docker run --rm --network victoria-metrics_logs alpine:3 wget -qO- \
  --post-data "query=project:app _time:14d (\"$id\" or requestId:\"$id\") | sort by (_time)" \
  http://hl-victoria-logs:9428/select/logsql/query
```

| Store   | Where the request's text and fields are                                        |
| ------- | ------------------------------------------------------------------------------ |
| Bundled | The whole line is JSON text in `_msg`                                          |
| Shared  | Each key is a field of its own, and the text is in `msg`. Ignore `_msg` there. |

Keep both halves of the `or`: each store needs a different one. In Grafana's Explore, use the data
source VictoriaLogs and the same query, with plain quotes and the id written out. With an external
store (`VLOGS_URL`), run the query there.

## What to look for

| Line                         | What it tells you                                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `level` is `error`           | The cause. The stack is in `data` for an unhandled error, else in `error` or `data`.                                |
| `msg` starts `<--`           | The request arrived. With no `-->` line, it was not answered.                                                       |
| `msg` starts `-->`           | The answer: method, path, status and time.                                                                          |
| `route`, on the `-->` line   | The handler's pattern. `/api/*` means no handler ran: the address is unknown, or a check refused the request first. |
| `jobId`, `kind` (the worker) | A job this request queued ([Background jobs](jobs.md)).                                                             |

Terminal colour codes may surround the status. A refusal such as a 404 has no `error` line: its
reason is in the answer's body.

## Go on from there

1. Find the handler of the `route`: search `apps/api` for the last part of its pattern. A route is
   often mounted under a prefix, so the full pattern may not appear in the code. For `/api/call/*`,
   the path of the `-->` line names an operation, and `apps/api/services/realtimeHub.ts` shows
   which feature it comes from.
2. Search the code for the `msg` of the error line.
3. For a job line, search again for its `jobId` to see each attempt.

## What has no line

- A request that never reached the API, such as one the proxy refused.
- A job queued outside a request, such as a scheduled one. Search for its `jobId` or `kind`.
- Lines written outside a request, such as at startup. They have no `requestId`.
- In the bundled store, lines older than 14 days.

## Next

- [API errors](api-errors.md)
- [Background jobs](jobs.md)
