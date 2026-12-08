// CCharacterData$$CalcAwakeningNodeStats — client Steam 1.4.23 (Assembly-CSharp.dll, Mono)
// Régénéré par `pnpm datagen:extract-cs` — NE PAS ÉDITER. Source : CCharacterData.cs.

	private void CalcAwakeningNodeStats()
	{
		ClearAwakeningBuff();
		List<CBuffTemplet> list = new List<CBuffTemplet>();
		Dictionary<STAT_TYPE, List<CCharacterAwakeningLevelTemplet>> dictionary = new Dictionary<STAT_TYPE, List<CCharacterAwakeningLevelTemplet>>();
		foreach (CAwakeningNodeData statAwakeningNode in GetStatAwakeningNodes())
		{
			if (statAwakeningNode.NodeTemplet.AwakeningType == AWAKENING_TYPE.UTILITY || !CheckNodeApply(statAwakeningNode))
			{
				continue;
			}
			switch (statAwakeningNode.LevelTemplet.OptionType)
			{
			case ITEM_OPTION_TYPE.IOT_STAT:
				if (!dictionary.ContainsKey(statAwakeningNode.LevelTemplet.StatType))
				{
					dictionary.Add(statAwakeningNode.LevelTemplet.StatType, new List<CCharacterAwakeningLevelTemplet>());
				}
				dictionary[statAwakeningNode.LevelTemplet.StatType].Add(statAwakeningNode.LevelTemplet);
				break;
			case ITEM_OPTION_TYPE.IOT_BUFF:
				foreach (string buffID in statAwakeningNode.LevelTemplet.BuffIDList)
				{
					CBuffTemplet buffTemplet = CBuffTempletContainer.Instance.GetBuffTemplet(buffID, 1);
					if (buffTemplet != null)
					{
						list.Add(buffTemplet);
					}
				}
				break;
			}
		}
		foreach (KeyValuePair<STAT_TYPE, List<CCharacterAwakeningLevelTemplet>> item in dictionary)
		{
			if (m_StatDic.TryGetValue(item.Key, out var value))
			{
				value.SetAwakeningNodeStatValue(item.Value);
			}
		}
		SkillManager.SetAwakeningNodeBuffTempletList(list);
	}
