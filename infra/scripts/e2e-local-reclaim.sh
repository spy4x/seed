# shellcheck shell=bash
# Sourced, after close-fds.sh, by every script here that starts containers or servers
# (e2e-local.sh, e2e/*/run.sh, run-throwaway.sh, files/run.sh, test-local.sh). A killed run never
# reaches its cleanup, so the next run of any of them removes what it left. A run is finished when
# its owner is this one and no process has its pid, whatever that process's command line says.

# The labels on a run's containers, images and networks, the file in its temporary folders, and the
# variable in the environment of its background processes.
E2E_RUN_LABEL=template-e2e-local-run
E2E_OWNER_LABEL=template-e2e-local-owner
E2E_OWNER_FILE=.e2e-local-owner
E2E_RUN_MARK=E2E_LOCAL_RUN
# A pid means something only on the same machine, for the same user and in the same pid namespace.
E2E_NAMESPACE=$(readlink /proc/self/ns/pid)
E2E_OWNER="$(id -u)@$(uname -n)/${E2E_NAMESPACE//[^0-9]/}"
# What `inspect` prints of a container's or an image's labels; a network's differ, see below.
E2E_LABELS="{{index .Config.Labels \"$E2E_OWNER_LABEL\"}} {{index .Config.Labels \"$E2E_RUN_LABEL\"}}"

# Marks a temporary folder as <run id>'s.
e2e_local_own() { # <dir> <run id>
  echo "$2 $E2E_OWNER" >"$1/$E2E_OWNER_FILE"
}

e2e_local_finished() { # <run id> <owner>
  [ "$2" = "$E2E_OWNER" ] && [[ "$1" =~ ^[0-9]+-[0-9]+$ ]] && [ ! -e "/proc/${1%-*}" ]
}

# Each engine call has a deadline and no inherited descriptor: the first call of a session may
# start a process that stays.
e2e_local_containers() { # <engine>
  local ids id line full owner run
  ids=$(without_inherited_fds timeout 30 "$1" ps --all --quiet \
    --filter "label=$E2E_OWNER_LABEL") || return 1
  for id in $ids; do
    # A container that another run removed meanwhile is not there to inspect or remove.
    line=$(without_inherited_fds timeout 30 "$1" inspect --format "{{.Id}} $E2E_LABELS" "$id" \
      2>/dev/null) || continue
    read -r full owner run <<<"$line"
    e2e_local_finished "$run" "$owner" || continue
    without_inherited_fds timeout 60 "$1" rm --force --volumes "$full" >/dev/null 2>&1 || true
  done
}

e2e_local_images() { # <engine>
  local ids id line owner run runs=" "
  ids=$(without_inherited_fds timeout 30 "$1" image ls --all --quiet \
    --filter "label=$E2E_OWNER_LABEL") || return 1
  for id in $ids; do
    line=$(without_inherited_fds timeout 30 "$1" image inspect --format "$E2E_LABELS" "$id" \
      2>/dev/null) || continue
    read -r owner run <<<"$line"
    e2e_local_finished "$run" "$owner" || continue
    [[ "$runs" == *" $run "* ]] || runs+="$run "
  done
  for run in $runs; do
    without_inherited_fds timeout 120 "$1" image prune --all --force \
      --filter "label=$E2E_RUN_LABEL=$run" --filter "label=$E2E_OWNER_LABEL=$E2E_OWNER" \
      >/dev/null 2>&1 || true
  done
}

# After the containers: a network with one still on it is not pruned.
e2e_local_networks() { # <engine>
  local ids id line owner run runs=" "
  ids=$(without_inherited_fds timeout 30 "$1" network ls --quiet \
    --filter "label=$E2E_OWNER_LABEL") || return 1
  for id in $ids; do
    # A network keeps its labels at the top, not under `.Config`.
    line=$(without_inherited_fds timeout 30 "$1" network inspect \
      --format "${E2E_LABELS//.Config./.}" "$id" 2>/dev/null) || continue
    read -r owner run <<<"$line"
    e2e_local_finished "$run" "$owner" || continue
    [[ "$runs" == *" $run "* ]] || runs+="$run "
  done
  for run in $runs; do
    without_inherited_fds timeout 60 "$1" network prune --force \
      --filter "label=$E2E_RUN_LABEL=$run" --filter "label=$E2E_OWNER_LABEL=$E2E_OWNER" \
      >/dev/null 2>&1 || true
  done
}

e2e_local_processes() {
  local hit pid
  while IFS= read -r -d '' hit; do
    pid=${hit#/proc/}
    pid=${pid%%/*}
    e2e_local_finished "${hit##*=}" "$E2E_OWNER" || continue
    # A container's processes are visible here too, and their run's pid is not ours to look up.
    [ "$(readlink "/proc/$pid/ns/pid" 2>/dev/null)" = "$E2E_NAMESPACE" ] || continue
    kill -KILL "$pid" 2>/dev/null || true
  done < <(LC_ALL=C grep -aszHxE "$E2E_RUN_MARK=[0-9]+-[0-9]+" /proc/[0-9]*/environ)
}

e2e_local_folders() { # <results folder, which holds the spec copies>
  local dir file run owner
  for dir in "${TMPDIR:-/tmp}"/template-e2e-local.* "$1"/.local-*; do
    [ -d "$dir" ] && [ ! -L "$dir" ] && [ -O "$dir" ] || continue
    file="$dir/$E2E_OWNER_FILE"
    [ -f "$file" ] && [ ! -L "$file" ] || continue
    run="" owner=""
    read -r run owner <"$file" || continue
    e2e_local_finished "$run" "$owner" || continue
    find "$dir" -delete 2>/dev/null || true
  done
}

# Removes what finished runs left. Returns 1 when the engine did not answer; the rest is done
# all the same.
e2e_local_reclaim() { # <engine, or empty when the run uses none> <results folder>
  local status=0
  if [ -n "$1" ]; then
    e2e_local_containers "$1" && e2e_local_images "$1" && e2e_local_networks "$1" || status=1
  fi
  e2e_local_processes
  e2e_local_folders "$2"
  return "$status"
}
