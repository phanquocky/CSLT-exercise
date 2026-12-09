#!/bin/sh
set -eu

mkdir -p /out/challenges /out/flags

for level_dir in levels/level[1-9]*/; do
    [ -d "$level_dir" ] || continue
    level_dir=${level_dir%/}
    id=${level_dir##*/}
    case ${id#level} in
        *[!0-9]*) continue ;;
    esac

    source_c="$level_dir/$id.c"
    source_cpp="$level_dir/$id.cpp"
    binary="/out/challenges/$id"
    set --
    if [ -f "$level_dir/build.flags" ]; then
        # shellcheck disable=SC2046
        set -- $(cat "$level_dir/build.flags")
    fi
    if [ -f "$source_c" ] && [ ! -f "$source_cpp" ]; then
        gcc -O0 -Wall -Wextra "$@" "$source_c" -o "$binary"
    elif [ -f "$source_cpp" ] && [ ! -f "$source_c" ]; then
        g++ -O0 -Wall -Wextra -static-libstdc++ -static-libgcc "$@" "$source_cpp" -o "$binary"
    else
        echo "$id: expected exactly one of $id.c or $id.cpp" >&2
        exit 1
    fi

    chmod 0555 "$binary"
    install -m 0444 "$level_dir/$id.flag" "/out/flags/$id.flag"
done
