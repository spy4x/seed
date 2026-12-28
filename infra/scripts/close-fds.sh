# shellcheck shell=bash
# Sourced. A child inherits every open descriptor, and a lock lives on one: heavy.sh's limiter
# holds a run's slot that way, so a server or a container monitor that outlives its script keeps
# the slot taken. Both functions leave descriptors 0, 1 and 2 only.

# Closes every descriptor above 2 of this shell, so only for a subshell that ends in `exec`. A
# background start is `( close_inherited_fds; exec <command…> ) &`: `$!` is then the command's
# own pid, which a function run with `&` would not give.
close_inherited_fds() {
  local path n
  for path in /dev/fd/*; do
    n=${path##*/}
    [ "$n" -le 2 ] || eval "exec $n>&-"
  done
}

# Runs <command…> in the foreground without them; the caller keeps its own.
without_inherited_fds() (
  close_inherited_fds
  exec "$@"
)
